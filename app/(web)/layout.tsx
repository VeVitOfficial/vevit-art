import WebChrome from "@/components/WebChrome";

// Všechny stránky webu vevit.art kromě portfolií: navigace, banner, patička a styly webu.
export default function WebLayout({ children }: { children: React.ReactNode }) {
  return <WebChrome>{children}</WebChrome>;
}
