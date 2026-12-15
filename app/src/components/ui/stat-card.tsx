import { Card } from "./card";

export function StatCard({ label, value, description, children }: {
  label: string;
  value: React.ReactNode;
  description: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-2">
      <h2 className="font-sans text-sm font-semibold text-muted-foreground">{label}</h2>
      <p className="font-heading text-2xl font-semibold">{value}</p>
      <p className="text-muted-foreground">{description}</p>
      {children}
    </Card>
  );
}
