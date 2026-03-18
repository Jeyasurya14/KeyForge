import { app } from "./app";

const server = app.listen(3000, () => {
  console.log("Server is running on http://localhost:3000");
});

export type AppServer = typeof server;
