import { useState } from "react";
import { DocumentUploadButton } from "../../components/DocumentUploadButton";
import { apiFetch } from "../../lib/api";

import { useAuth } from "../../auth/AuthContext";
import { AssistantChat } from "./AssistantChat";

const card = "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6";

export function Knowledge() {
  const { user } = useAuth();
  const [uploading, setUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadError, setUploadError] = useState("");
  async function upload([file]: File[]) {
    setUploading(true);
    setUploadStatus("");
    setUploadError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await apiFetch("/knowledge/documents/upload", { method: "POST", body: form });
      if (!response.ok) {
        const problem = await response.json().catch(() => null);
        throw new Error(response.status === 403
          ? "Only the owner or a moderator can upload agency knowledge."
          : typeof problem?.detail === "string" ? problem.detail : "Upload failed.");
      }
      setUploadStatus(`${file.name} is ready to search.`);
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
      <section className={card}>
        <h2 className="text-lg font-semibold">Add agency knowledge</h2>
        <p className="text-sm">Upload .txt files (max 50,000 characters each). Multi-file upload supported</p>
        <div className="flex flex-wrap items-center gap-4">
          <DocumentUploadButton
            label={uploading ? "Indexing…" : "Upload text document"}
            accept=".txt,text/plain"
            disabled={uploading}
            onSelect={upload}
          />
          <a href="/examples/maarif-viewings.txt" download className="text-sm text-blue-700 underline">Download example policy</a>
        </div>
        {uploadStatus && <p role="status" className="text-sm text-green-800">{uploadStatus}</p>}
        {uploadError && <p role="alert" className="text-sm text-red-700">{uploadError}</p>}
      </section>
    </div>
  );
}
