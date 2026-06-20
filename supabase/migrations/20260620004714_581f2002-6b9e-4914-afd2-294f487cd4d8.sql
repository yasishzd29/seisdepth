
CREATE TABLE public.velocity_models (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  layers JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.velocity_models TO authenticated;
GRANT ALL ON public.velocity_models TO service_role;

ALTER TABLE public.velocity_models ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own models"
  ON public.velocity_models FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own models"
  ON public.velocity_models FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own models"
  ON public.velocity_models FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own models"
  ON public.velocity_models FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE TRIGGER update_velocity_models_updated_at
  BEFORE UPDATE ON public.velocity_models
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX velocity_models_user_id_idx ON public.velocity_models(user_id, updated_at DESC);
