import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text } from "@react-email/components";

export type PortalTipTemplateProps = {
  autor: string;
  obor: string;
  tema: string;
  text: string;
  spravaUrl: string;
};

function Field({ label, value }: { label: string; value: string }) {
  return (
    <Section style={{ marginBottom: 4 }}>
      <Text style={{ margin: 0, fontSize: 12, color: "#2E9E6B", fontWeight: 600 }}>{label.toUpperCase()}</Text>
      <Text style={{ margin: "2px 0 0", fontSize: 15, color: "#FFFFFF", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
        {value}
      </Text>
    </Section>
  );
}

/** E-mail týmu: umělec poslal tip do Zákulisí, čeká na schválení. */
export default function PortalTipTemplate({ autor, obor, tema, text, spravaUrl }: PortalTipTemplateProps) {
  return (
    <Html>
      <Head />
      <Preview>{`Nový tip do Zákulisí od ${autor} | VeVit Art`}</Preview>
      <Body style={{ backgroundColor: "#0D0D0D", color: "#FFFFFF", fontFamily: "Arial, Helvetica, sans-serif" }}>
        <Container style={{ maxWidth: 560, margin: "0 auto", padding: "32px 24px" }}>
          <Heading style={{ fontSize: 22, color: "#2E9E6B", margin: "0 0 4px" }}>Nový tip čeká na schválení</Heading>
          <Text style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", margin: "0 0 24px" }}>VeVit Art, Zákulisí</Text>
          <Hr style={{ borderColor: "rgba(255,255,255,0.1)", margin: "0 0 24px" }} />

          <Field label="Autor" value={autor} />
          <Field label="Obor" value={obor} />
          <Field label="Téma" value={tema} />
          <Field label="Tip" value={text} />

          <Button
            href={spravaUrl}
            style={{ marginTop: 20, padding: "12px 22px", backgroundColor: "#2E9E6B", color: "#FFFFFF", fontWeight: 600, borderRadius: 2 }}
          >
            Otevřít správu Zákulisí
          </Button>

          <Hr style={{ borderColor: "rgba(255,255,255,0.1)", margin: "24px 0" }} />
          <Text style={{ fontSize: 12, color: "rgba(255,255,255,0.4)", margin: 0 }}>VeVit Art — vevit.art</Text>
        </Container>
      </Body>
    </Html>
  );
}
