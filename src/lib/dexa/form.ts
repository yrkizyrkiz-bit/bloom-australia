import type { DexaSourceFile } from "@/lib/dexa/import-policy";

/** The report files sent with an import form, in the order they were chosen. */
export async function dexaFilesFromForm(form: FormData): Promise<DexaSourceFile[]> {
  const files: DexaSourceFile[] = [];
  for (const entry of form.getAll("files")) {
    if (!(entry instanceof File)) continue;
    files.push({ fileName: entry.name, bytes: new Uint8Array(await entry.arrayBuffer()) });
  }
  return files;
}
