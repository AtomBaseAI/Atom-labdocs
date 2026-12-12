// Read-only DB inspection: find modules with downloadButtons and labs with
// external links, to pick a good candidate for PDF export verification.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const mods = await db.module.findMany({
  where: { downloadButtons: { not: null } },
  select: {
    id: true,
    title: true,
    downloadButtons: true,
    lab: { select: { title: true, linkType: true, linkUrl: true, course: { select: { title: true } } } },
  },
  take: 10,
});

console.log("Modules with downloadButtons:", JSON.stringify(mods, null, 2));

const labsWithLinks = await db.lab.findMany({
  where: { linkType: { not: "none" }, linkUrl: { not: null } },
  select: { id: true, title: true, linkType: true, linkUrl: true, course: { select: { title: true } } },
  take: 10,
});

console.log("Labs with links:", JSON.stringify(labsWithLinks, null, 2));

const testMod = await db.module.findUnique({
  where: { id: "cmxjhogvx0003lb08wbj2vw3w" },
  select: {
    title: true,
    explanationHidden: true,
    flowHidden: true,
    outputHidden: true,
    overview: true,
    flow: true,
    downloadButtons: true,
  },
});
console.log("Test Module:", JSON.stringify(testMod, null, 2));

await db.$disconnect();
