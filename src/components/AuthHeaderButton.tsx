import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { User } from "lucide-react";

export function AuthHeaderButton() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setSignedIn(!!data.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setSignedIn(!!session?.user);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  if (signedIn === null) return null;

  return signedIn ? (
    <Button asChild variant="outline" size="sm">
      <Link to="/profile"><User className="h-4 w-4 mr-1" /> Profile</Link>
    </Button>
  ) : (
    <Button asChild size="sm">
      <Link to="/auth">Sign in</Link>
    </Button>
  );
}
