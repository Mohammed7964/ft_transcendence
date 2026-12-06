"""Stream Gemini responses and handle property/availability tool calls."""
import asyncio
import json
import logging
import os
from google import genai
from google.genai import types
from app.booking_client import get_availability
from app.chat_policy import REDIRECT, allowed_question, clearly_off_topic
from app.prompt import system_prompt
from app.rag import agency_knowledge_tool
from app.property_client import search_properties as search_backend

logger = logging.getLogger(__name__)
MAX_TOOL_ROUNDS = 4


def event(name, data):
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


async def stream_chat(request, *, darija_only=False):
    redirect = "نقدر نعاونك فالعقارات، فمعلومات الوكالة ولا فمواعيد الزيارات. شنو بغيتي تعرف؟" if darija_only else REDIRECT
    if clearly_off_topic(request.message):
        yield event('text', {'text': redirect})
        yield event('done', {})
        return
    key = os.getenv('GEMINI_API_KEY')
    if not key:
        yield event('error', {'message': 'AI service configuration is incomplete.'})
        return
    declarations = [
        types.FunctionDeclaration(name='search_properties', description='Search properties',
            parameters_json_schema={'type': 'object', 'properties': {
                'city': {'type': 'string'}, 'property_type': {'type': 'string'},
                'max_price': {'type': 'integer'}, 'bedrooms': {'type': 'integer'}}}),
        types.FunctionDeclaration(name='get_availability', description='Check visit slots',
            parameters_json_schema={'type': 'object', 'properties': {
                'property_id': {'type': 'string'}, 'preferred_date': {'type': 'string'}},
                'required': ['property_id', 'preferred_date']}),
    ]
    contents = [types.Content(role='user' if m.role == 'user' else 'model',
                parts=[types.Part.from_text(text=m.content)]) for m in request.history]
    contents.append(types.Content(role='user', parts=[types.Part.from_text(text=request.message)]))
    try:
        async with asyncio.timeout(90):
            async with genai.Client(api_key=key, http_options=types.HttpOptions(timeout=30000)).aio as client:
                if not await allowed_question(client, request.message, request.history):
                    yield event('text', {'text': redirect})
                    yield event('done', {})
                    return
                knowledge_tool = await agency_knowledge_tool()
                if knowledge_tool is not None:
                    declarations.append(types.FunctionDeclaration(name='search_agency_knowledge',
                        description='Find the agency’s documented answer to a policy question',
                        parameters_json_schema={'type': 'object', 'properties': {'question': {'type': 'string'}},
                                                'required': ['question']}))
                config = types.GenerateContentConfig(
                    system_instruction=system_prompt(darija_only=darija_only, knowledge_available=knowledge_tool is not None),
                    tools=[types.Tool(function_declarations=declarations)],
                    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True))
                for round_index in range(MAX_TOOL_ROUNDS + 1):
                    final_round = round_index == MAX_TOOL_ROUNDS
                    if final_round:
                        config.tool_config = types.ToolConfig(
                            function_calling_config=types.FunctionCallingConfig(mode='NONE'))
                    calls, model_parts = [], []
                    got_text = False
                    stream = await client.models.generate_content_stream(
                        model=os.getenv('GEMINI_MODEL', 'gemini-flash-latest'), contents=contents, config=config)
                    async for chunk in stream:
                        if not chunk.candidates or not chunk.candidates[0].content:
                            continue
                        for part in chunk.candidates[0].content.parts or []:
                            if part.function_call:
                                calls.append(part.function_call)
                                model_parts.append(part)
                            elif part.text and not part.thought:
                                got_text = True
                                yield event('text', {'text': part.text})
                    if not calls:
                        yield event('done', {}) if got_text else event('error', {'message': 'Empty AI response.'})
                        return
                    if final_round:
                        yield event('error', {'message': 'The AI did not finish its answer.'})
                        return
                    contents.append(types.Content(role='model', parts=model_parts))
                    responses = []
                    for call in calls:
                        args = dict(call.args or {})
                        if call.name == 'search_properties':
                            args = {k: v for k, v in args.items() if k in ('city', 'property_type', 'max_price', 'bedrooms')}
                            result = await search_backend(**args)
                            result['source'] = 'backend'
                        elif call.name == 'get_availability':
                            result = await get_availability(**args)
                        elif call.name == 'search_agency_knowledge' and knowledge_tool is not None:
                            result = await knowledge_tool(args['question'])
                            if not result.get('sources'):
                                knowledge_tool = None
                                config.system_instruction = system_prompt(darija_only=darija_only)
                                config.tools = [types.Tool(function_declarations=[
                                    declaration for declaration in declarations if declaration.name != 'search_agency_knowledge'])]
                        else:
                            result = {'error': 'Unknown tool.'}
                        yield event('tool', {'name': call.name, 'result': result})
                        responses.append(types.Part.from_function_response(name=call.name, response=result))
                    contents.append(types.Content(role='user', parts=responses))
    except Exception as error:
        logger.warning('Streaming failed: %s', type(error).__name__)
        yield event('error', {'message': 'The AI service is temporarily unavailable.'})
