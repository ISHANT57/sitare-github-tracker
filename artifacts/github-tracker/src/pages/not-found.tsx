import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-[60dvh] w-full items-center justify-center px-4 py-10">
      <Card className="w-full max-w-md">
        <CardContent className="space-y-3 pt-6">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-7 w-7 shrink-0 text-destructive" />
            <h1 className="page-title">Page not found</h1>
          </div>
          <p className="text-sm text-muted-foreground">That page doesn't exist, or it has moved.</p>
          <Link href="/dashboard" className="inline-block text-sm font-medium text-primary hover:underline">
            Go to the dashboard
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
