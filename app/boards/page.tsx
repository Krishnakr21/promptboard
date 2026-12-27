import type { Metadata } from 'next';
import { BoardList } from '@/components/board-list';
import { Header } from '@/components/header';

export const metadata: Metadata = { title: 'My boards' };

export default function Boards() {
  return (
    <>
      <Header />
      <BoardList />
    </>
  );
}
