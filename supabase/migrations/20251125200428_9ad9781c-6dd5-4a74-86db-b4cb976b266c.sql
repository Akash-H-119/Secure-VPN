-- Create storage bucket for file transfers
INSERT INTO storage.buckets (id, name, public)
VALUES ('file-transfers', 'file-transfers', false)
ON CONFLICT (id) DO NOTHING;

-- Storage policies for file transfers
CREATE POLICY "Users can upload their own files"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'file-transfers' AND
  auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Users can view files they sent or received"
ON storage.objects FOR SELECT
TO authenticated
USING (
  bucket_id = 'file-transfers' AND
  (
    auth.uid()::text = (storage.foldername(name))[1] OR
    EXISTS (
      SELECT 1 FROM public.file_transfers
      WHERE file_path = name
      AND (sender_id = auth.uid() OR recipient_id = auth.uid())
    )
  )
);

CREATE POLICY "Users can delete their own uploaded files"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'file-transfers' AND
  auth.uid()::text = (storage.foldername(name))[1]
);