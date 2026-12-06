FROM python:3.12-slim

WORKDIR /app

# Use current Python timezone data for appointment times.
ENV PYTHONTZPATH=""

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY . .

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]