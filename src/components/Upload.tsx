"use client";
import { useState } from "react";
import { validImage } from "@/modules/attachments";
export default function Upload({
  pending,
  disabled,
  spoiler,
}: {
  pending: (busy: boolean) => void;
  disabled: boolean;
  spoiler: boolean;
}) {
  const [files, set] = useState<string[]>([]),
    [status, msg] = useState("");
  return (
    <fieldset disabled={disabled}>
      <legend>Attach up to four images · 5 MB each</legend>
      <input
        type="file"
        aria-label="Attach image"
        accept="image/webp,image/png,image/jpeg"
        disabled={spoiler || files.length >= 4 || status === "Uploading…"}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          e.target.value = "";
          if (!validImage(file.type, file.size)) {
            msg("Choose a JPEG, PNG or WebP image up to 5 MB.");
            return;
          }
          pending(true);
          msg("Uploading…");
          try {
            const res = await fetch("/api/upload/sign", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ size: file.size, type: file.type }),
            });
            if (!res.ok) throw Error();
            const { id, url } = await res.json();
            if (
              typeof id !== "string" ||
              !id ||
              typeof url !== "string" ||
              !url
            )
              throw Error();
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
            pending(false);
          }
        }}
      />
      {spoiler && files.length > 0 && (
        <p role="alert">Remove images before publishing a spoiler.</p>
      )}
      <span role="status">{status}</span>

      {files.map((id, i) => (
        <div key={id}>
          <input type="hidden" name="upload" value={id} />
          <input
            aria-label={"Describe image " + (i + 1)}
            pattern=".*\S.*"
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
