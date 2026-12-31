import type { APIRoute } from "astro";
import { langs } from "@tunnelde/ui/links";
import { searchIndex, tags, indexName } from "../../lib/library.ts";

export function getStaticPaths() {
  return langs.flatMap((lang) =>
    Array.from(tags.keys(), (channel) => ({
      params: { name: indexName(lang, channel) },
      props: { lang, channel },
    })),
  );
}

export const GET: APIRoute = ({ props }) => {
  const { lang, channel } = props;
  return Response.json(searchIndex(lang, channel));
};
