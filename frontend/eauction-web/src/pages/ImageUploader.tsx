import { useState } from "react";

type Props = {
  onFilesSelected: (files: File[]) => void;
};

export default function ImageUploader({ onFilesSelected }: Props) {
  const [previews, setPreviews] = useState<string[]>([]);

  return (
    <div>
      <input
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          onFilesSelected(files);
          // previews
          const urls = files.map((f) => URL.createObjectURL(f));
          setPreviews(urls);
          // clear ObjectURLs when changed
          setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 0);
        }}
        className="block text-sm"
      />
      {previews.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mt-2">
          {previews.map((u, i) => (
            <img key={i} src={u} alt={`preview-${i}`} className="rounded-xl border border-white/10 object-cover w-full h-28" />
          ))}
        </div>
      )}
    </div>
  );
}
