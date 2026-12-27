import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Editor } from '@/components/editor/editor';

export const metadata: Metadata = { title: 'Board' };

export default async function BoardPage({ params, searchParams }: PageProps<'/board/[[...id]]'>) {
  const [id, ...rest] = (await params).id ?? [];
  if (rest.length) notFound();
  const { example } = await searchParams;
  return <Editor id={id} example={typeof example === 'string' ? example : undefined} />;
}
