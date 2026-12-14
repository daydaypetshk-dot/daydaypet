import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import PetEncyclopediaClient from "../PetEncyclopediaClient";
import {
  getCategoryMeta,
  PET_ENCYCLOPEDIA_CATEGORIES,
  type PetEncyclopediaCategory,
} from "@/lib/breeds/encyclopedia-data";

export function generateStaticParams() {
  return PET_ENCYCLOPEDIA_CATEGORIES.map((c) => ({ category: c.key }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  const meta = getCategoryMeta(category);
  if (!meta) return { title: "寵物圖鑑｜日日寵 DayDayPet" };
  return {
    title: `${meta.icon} ${meta.seoTitle}｜日日寵 DayDayPet`,
    description: meta.seoDesc,
  };
}

export default async function BreedCategoryPage({
  params,
}: {
  params: Promise<{ category: string }>;
}) {
  const { category } = await params;
  const meta = getCategoryMeta(category);
  if (!meta) notFound();
  return (
    <Suspense fallback={null}>
      <PetEncyclopediaClient initialCategory={meta.key as PetEncyclopediaCategory} />
    </Suspense>
  );
}
