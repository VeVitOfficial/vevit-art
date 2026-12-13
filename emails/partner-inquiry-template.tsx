import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from "@react-email/components";

export type PartnerInquiryTemplateProps = {
  firma: string;
  jmeno: string;
  email: string;
  telefon?: string | null;
  typ: string;
  /** Jméno vybraného umělce (už přeložené z nicku), nebo nic. */
  umelec?: string | null;
  zprava: string;
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <Section style={{ marginBottom: 4 }}>
      <Text style={{ margin: 0, fontSize: 12, color: "#2E9E6B", fontWeight: 600 }}>
        {label.toUpperCase()}
      </Text>
      <Text style={{ margin: "2px 0 0", fontSize: 15, color: "#FFFFFF", lineHeight: 1.5 }}>
        {value}
      </Text>
    </Section>
  );
}

export default function PartnerInquiryTemplate({
  firma,
  jmeno,
  email,
  telefon,
  typ,
  umelec,
  zprava,
}: PartnerInquiryTemplateProps) {
  return (
    <Html>
      <Head />
      <Preview>{`Nová poptávka spolupráce od ${firma} | VeVit Art`}</Preview>
      <Body style={{ backgroundColor: "#0D0D0D", color: "#FFFFFF", fontFamily: "Arial, Helvetica, sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "32px 24px" }}>
          <Heading style={{ fontSize: 22, color: "#2E9E6B", margin: "0 0 4px" }}>
            Nová poptávka spolupráce
          </Heading>
          <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: "0 0 24px" }}>
            VeVit Art, formulář pro firmy
          </Text>
          <Hr style={{ borderColor: "rgba(255,255,255,0.1)", margin: "0 0 24px" }} />

          <Field label="Firma" value={firma} />
          <Field label="Kontaktní osoba" value={jmeno} />
          <Field label="Email" value={email} />
          <Field label="Telefon" value={telefon || "Neuvedeno"} />
          <Field label="Typ spolupráce" value={typ} />
          <Field label="Umělec" value={umelec || "Bez preference"} />
          <Field label="Popis spolupráce" value={zprava} />

          <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: "16px 0 0" }}>
            Odpovědět můžete přímo na e-mail odesílatele ({email}) přes Reply.
          </Text>

          <Hr style={{ borderColor: "rgba(255,255,255,0.1)", margin: "24px 0" }} />
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", margin: 0 }}>
            VeVit Art — vevit.art
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
