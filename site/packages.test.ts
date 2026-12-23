import { expect, test } from "vite-plus/test";
import { demo } from "./packages";

test("the demo retries invalid ports and uses both answers", async () => {
  const log: string[] = [];
  const flow = demo((title, value) => log.push(title, value));
  await flow.next();
  await flow.next("65536");
  expect(log).toContain("Invalid port");
  await flow.next("4321");
  expect((await flow.next("no")).done).toBe(true);
  expect(log).toContainEqual(expect.stringContaining("http://localhost:4321/"));
  expect(log).toContainEqual(expect.stringContaining('"open": false'));
});
