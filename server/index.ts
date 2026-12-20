import { createApp } from './app.ts';

const PORT = Number(process.env.PORT ?? 3001);
const DB_PATH = process.env.DB_PATH;

const { app } = createApp(DB_PATH);

app.listen(PORT, () => {
  console.log(`DeskFlow ticketing server running at http://localhost:${PORT}`);
});
