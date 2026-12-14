import type { Metadata } from "next";
import { Suspense } from "react";

import PetEncyclopediaClient from "./PetEncyclopediaClient";
import { ALL_PET_BREEDS } from "@/lib/breeds/encyclopedia-data";

export const metadata: Metadata = {
  title: "📖 香港常見寵物圖鑑（貓・狗・雀・兔・龜・倉鼠・蜥蜴）｜日日寵 DayDayPet",
  description: `收錄香港最常見 7 大類共 ${ALL_PET_BREEDS.length} 種家庭寵物圖鑑，涵蓋唐貓、唐狗、柴犬、哥基、鸚鵡、垂耳兔、巴西龜、黃金鼠、豹紋守宮等外觀特徵、性格與香港飼養貼士。`,
};

export default function BreedsEncyclopediaPage() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "香港常見寵物圖鑑｜日日寵 DayDayPet",
    description: metadata.description,
    url: "https://www.daydaypethk.com/breeds",
    numberOfItems: ALL_PET_BREEDS.length,
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <Suspense fallback={null}>
        <PetEncyclopediaClient initialCategory="all" />
      </Suspense>
    </>
  );
}
