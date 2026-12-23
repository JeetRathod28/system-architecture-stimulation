import { Footer } from "@/components/site/footer";

export default function ReadingLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <Footer />
    </>
  );
}
