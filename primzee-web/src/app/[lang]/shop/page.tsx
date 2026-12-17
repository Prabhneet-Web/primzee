import { shopMetadata, ShopPage } from "@/components/shop/ShopPage";

export const generateMetadata = () => shopMetadata();

export default function Shop({ searchParams }: PageProps<"/[lang]/shop">) {
  return <ShopPage searchParams={searchParams} />;
}
