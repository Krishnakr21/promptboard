import type { Metadata } from 'next';
import { AccountForm } from '@/components/account-form';
import { Header } from '@/components/header';
import { localPath } from '@/lib/server/http';

export const metadata: Metadata = { title: 'Sign up' };

export default async function SignUp({ searchParams }: PageProps<'/signup'>) {
  const { next, error } = await searchParams;
  return (
    <>
      <Header />
      <AccountForm kind="signup" next={localPath(String(next ?? ''))} problem={String(error ?? '')} />
    </>
  );
}
