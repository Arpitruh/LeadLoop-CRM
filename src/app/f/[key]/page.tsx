import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import PublicEnquiryForm from "@/components/public-enquiry-form";
export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const form = await prisma.publicForm.findUnique({
    where: { publicKey: key },
    include: { business: { select: { name: true } } },
  });
  if (!form?.enabled) notFound();
  return (
    <main className="auth-grid min-h-screen flex flex-col justify-center items-center px-5 py-12">
      <div className="w-full max-w-xl">
        <p className="heading text-2xl text-teal-800 mb-8 text-center">✦ LeadLoop.</p>
        <div className="text-center mb-7">
          <p className="small-section text-teal-800">ENQUIRY FORM</p>
          <h1 className="heading text-3xl mt-3">Contact {form.business.name}</h1>
          <p className="muted text-sm mt-2">
            Tell us what you need and we&apos;ll get back to you.
          </p>
        </div>
        <PublicEnquiryForm formKey={key} />
      </div>
    </main>
  );
}
