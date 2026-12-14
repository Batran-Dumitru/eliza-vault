// Imported first: elizaOS reads these when its modules load (a plain assignment in chat.ts would run too late).
process.env.LOG_LEVEL ??= "fatal"; // elizaOS logs prompts; keep them off the screen
process.env.PGLITE_DATA_DIR ??= "memory://"; // no database files on disk
process.env.DOTENV_CONFIG_QUIET ??= "true";
