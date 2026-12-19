import "./portfolio.css";

// Portfolia mají vlastní vzhled: žádná navigace, patička ani styly webu (ty přidává jen
// skupina (web)). <html> a <body> dává kořenový layout, tady jen základní reset.
export default function PortfolioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
