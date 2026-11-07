import { redirect } from 'next/navigation';

export default async function WorkspaceRedirectPage({
  searchParams,
}: {
  searchParams?: Promise<{ topicId?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const topicQuery = params?.topicId ? `?topicId=${params.topicId}` : '';
  redirect(`/pipelines${topicQuery}`);
}
