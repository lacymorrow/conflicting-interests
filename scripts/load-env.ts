// Scripts run outside Next, so nothing else reads .env for them.
// Variables already set in the shell win.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
