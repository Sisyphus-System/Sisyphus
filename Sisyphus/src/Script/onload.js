import { exists, create, mkdir, BaseDirectory } from "@tauri-apps/plugin-fs";
import Database from "@tauri-apps/plugin-sql";

const dbExists = await exists("database.db", {
  baseDir: BaseDirectory.AppData,
});

if (!dbExists) {
  await mkdir("", { baseDir: BaseDirectory.AppData, recursive: true });
  const dbFile = await create("database.db", {
    baseDir: BaseDirectory.AppData,
  });
  await dbFile.close();
} else {
  const db = await Database.load("sqlite:database.db");
}
