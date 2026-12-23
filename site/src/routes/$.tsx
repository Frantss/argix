import { createFileRoute, notFound } from "@tanstack/solid-router";
import { routes, topics } from "../../docs";
import { type Book, books, guides, sections } from "../../guides";
import { Page } from "../page";

export const Route = createFileRoute("/$")({
  loader: async ({ params }) => {
    const id = routes.get(`/${params._splat?.replace(/\/$/, "")}`);
    if (!id) throw notFound();
    if (
      !import.meta.env.SSR &&
      (topics.has(id) || id.startsWith("book.") || id === "play")
    )
      await import("../../playground");
    const title =
      topics.get(id)?.title ??
      guides[id]?.title ??
      sections[id as keyof typeof sections] ??
      books[id.slice(5) as Book]?.title ??
      { play: "Playground", examples: "Examples" }[id] ??
      `@argix/${id}`;
    return { id, title };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.title ?? "Documentation"} | Argix` }],
  }),
  remountDeps: ({ params }) => params._splat,
  component: Topic,
});
function Topic() {
  const data = Route.useLoaderData();
  return <Page id={data().id} />;
}
