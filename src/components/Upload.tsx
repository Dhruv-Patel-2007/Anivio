"use client";
import { useState } from "react";
export default function Upload() {
  const [files, set] = useState<string[]>([]),
    [status, msg] = useState("");
  return (
    <fieldset>
      <legend>Attach up to four images · 5 MB each</legend>
      <input
        type="file"
        accept="image/webp,image/png,image/jpeg"
        disabled={files.length >= 4 || status === "Uploading…"}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = "";
          const submit =
            e.target.form?.querySelector<HTMLButtonElement>("button.primary");
          if (submit) submit.disabled = true;
          msg("Uploading…");
          try {
            if (
              file.size < 1 ||
              file.size > 5242880 ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type)
            )
              throw Error();
            const res = await fetch("/api/upload/sign", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ size: file.size, type: file.type }),
            });
            if (!res.ok) throw Error();
            const { id, url } = await res.json();
            if (!id || !url) throw Error();
            if (
              !(
                await fetch(url, {
                  method: "PUT",
                  headers: { "Content-Type": file.type },
                  body: file,
                })
              ).ok
            )
              throw Error();
            set((current) => [...current, id]);
            msg("");
          } catch {
            msg("Upload failed. Check the size and format or try again later.");
          } finally {
            if (submit) submit.disabled = false;
          }
        }}
      />
      <span role="status">{status}</span>

      {files.map((id, i) => (
        <div key={id}>
          <input type="hidden" name="upload" value={id} />
          <input
            placeholder={"Describe image " + (i + 1)}
            name={"alt-" + id}
            required
            maxLength={500}
          />
          <button
            type="button"
            onClick={() => set(files.filter((x) => x !== id))}
          >
            Remove
          </button>
        </div>
      ))}
    </fieldset>
  );
}
