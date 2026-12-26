import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { depthAtTwt, type CheckshotPick, type ConvertedHorizon } from "@/lib/twt-depth";

export function CheckshotResiduals({ title, picks, horizons, fitEnd }: {
  title: string;
  picks: CheckshotPick[];
  horizons: ConvertedHorizon[];
  fitEnd?: number;
}) {
  const rows = picks.map(({ twt, depth }) => {
    const modelled = depthAtTwt(horizons, twt);
    return { twt, depth, modelled, residual: modelled === null ? null : depth - modelled };
  });
  const errors = rows.flatMap(({ residual }) => residual === null ? [] : [residual]);
  const bias = errors.length ? errors.reduce((sum, error) => sum + error / errors.length, 0) : null;
  const rmse = errors.length
    ? errors.reduce((norm, error) => Math.hypot(norm, error / Math.sqrt(errors.length)), 0)
    : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle as="h2" className="text-base">{title}</CardTitle>
        <CardDescription>Residual = observed depth − modelled depth.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm tabular-nums">
          {errors.length} evaluated · Bias {bias?.toFixed(2) ?? "—"} m · RMSE {rmse?.toFixed(2) ?? "—"} m
        </p>
        <Table>
          <TableHeader><TableRow>
            <TableHead>TWT (ms)</TableHead><TableHead>Observed (m)</TableHead>
            <TableHead>Modelled (m)</TableHead><TableHead>Residual (m)</TableHead>
          </TableRow></TableHeader>
          <TableBody>
            {rows.map(({ twt, depth, modelled, residual }) => (
              <TableRow key={twt}>
                <TableCell>{twt}{fitEnd !== undefined && twt > fitEnd && <span className="block text-xs text-muted-foreground">Extrapolated</span>}</TableCell>
                <TableCell>{depth.toFixed(1)}</TableCell>
                <TableCell>{modelled?.toFixed(1) ?? "—"}</TableCell>
                <TableCell>{residual?.toFixed(1) ?? "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
