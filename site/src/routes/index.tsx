import { createFileRoute } from "@tanstack/solid-router";
import { Page } from "../page";
export const Route = createFileRoute("/")({
  component: () => <Page id="home" />,
});
