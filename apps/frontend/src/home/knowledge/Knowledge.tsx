import { useState } from "react";
import type { FormEvent } from "react";
import { apiFetch } from "../../lib/api";

import { useAuth } from "../../auth/AuthContext";
import { AssistantChat } from "./AssistantChat";

const card = "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6";
const button = "rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50";

async function postKnowledge<T>(path: string, data: object): Promise<T> {
  const response = await apiFetch("/knowledge/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    throw new Error(typeof problem?.detail === "string" ? problem.detail : "Request failed. Please try again.");
  }
  return response.json();
}

export function Knowledge() {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState("");
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("document");
    if (!(file instanceof File)) return;
    setUploading(true);
    setUploadStatus("");
    setUploadError("");
    try {
      if (!file.name.toLowerCase().endsWith(".txt")) throw new Error("Choose a .txt file.");
      if (file.size > 200_000) throw new Error("Choose a document under 50,001 characters.");
      const text = (await file.text()).trim();
      if (!text || [...text].length > 50_000) throw new Error("The document must contain 1 to 50,000 characters.");
      const title = file.name.slice(0, -4).trim() || "Untitled document";
      if (title.length > 200) throw new Error("Shorten the file name to 200 characters or fewer.");
      const result = await postKnowledge<{ chunks: number }>("documents", { title, text });
      setUploadStatus(`Indexed ${title} in ${result.chunks} searchable passage${result.chunks === 1 ? "" : "s"}.`);
      form.reset();
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-12 sm:px-8">
      <h1 className="text-3xl font-bold text-slate-900">AI Knowledge</h1>
      {user?.role === "owner" && <AssistantChat />}
      <form className={card} onSubmit={upload}>
        <h2 className="text-lg font-semibold">Add agency knowledge</h2>
        <label className="block text-sm" htmlFor="knowledge-file">Text document (.txt), up to 50,000 characters</label>
        <input id="knowledge-file" name="document" type="file" accept=".txt,text/plain" required disabled={uploading}
          className="block w-full text-sm file:mr-3 file:rounded-lg file:bg-slate-100 file:px-3 file:py-2" />
        <div className="flex flex-wrap items-center gap-4">
          <button className={button} disabled={uploading}>{uploading ? "Indexing…" : "Upload document"}</button>
          <a href="/examples/maarif-viewings.txt" download className="text-sm text-blue-700 underline">Download example policy</a>
        </div>
        {uploadStatus && <p role="status" className="text-sm text-green-800">{uploadStatus}</p>}
        {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
      </form>
    </div>
  );
}
