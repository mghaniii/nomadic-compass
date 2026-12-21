import { connection } from 'next/server';
import { redirect } from 'next/navigation';

export default async function WorkspaceRedirectPage({
  searchParams,
}: {
  searchParams?: Promise<{ topicId?: string }>;
}) {
  await connection();
  const params = searchParams ? await searchParams : {};
  const topicQuery = params?.topicId ? `?topicId=${params.topicId}` : '';
  redirect(`/pipelines${topicQuery}`);
}
