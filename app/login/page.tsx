import type { Metadata } from 'next';
import { AccountForm } from '@/components/account-form';
import { Header } from '@/components/header';
import { localPath } from '@/lib/server/http';

export const metadata: Metadata = { title: 'Log in' };

export default async function LogIn({ searchParams }: PageProps<'/login'>) {
  const { next, error } = await searchParams;
  return (
    <>
      <Header />
      <AccountForm kind="login" next={localPath(String(next ?? ''))} problem={String(error ?? '')} />
    </>
  );
}
