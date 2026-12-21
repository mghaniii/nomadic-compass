import { redirect } from 'next/navigation';

// @next-codemod-ignore Cache Components adoption: this segment temporarily allows blocking.
// Remove this opt-out after verifying the segment passes validation without it.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function WorkspaceRedirectPage({
  searchParams,
}: {
  searchParams?: Promise<{ topicId?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  const topicQuery = params?.topicId ? `?topicId=${params.topicId}` : '';
  redirect(`/pipelines${topicQuery}`);
}
