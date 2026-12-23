// Project screenshots at the sizes the pages show them. The originals run to several megabytes.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { getConfiguredImageService, imageConfig } from "astro:assets";
import type { APIRoute } from "astro";
import type { LocalImageService } from "astro";
import projectsData from "../../../data/projects.json";
import { getProjectSlug, shotWidths, type Project } from "../../../utils";

const projects = projectsData.projects as Project[];

export const getStaticPaths = () =>
  projects.flatMap((project) => shotWidths.map((width) => ({ params: { width: String(width), slug: getProjectSlug(project) }, props: { image: project.image } })));

export const GET: APIRoute = async ({ params, props }) => {
  const service = (await getConfiguredImageService()) as LocalImageService;
  const source = await readFile(join("public", props.image));
  const { data } = await service.transform(source, { src: props.image, width: Number(params.width), format: "webp", quality: 80 }, imageConfig);
  return new Response(new Uint8Array(data), { headers: { "Content-Type": "image/webp" } });
};
