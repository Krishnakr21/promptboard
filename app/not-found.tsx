import { Header } from '@/components/header';

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="message">
        <h1>There is no page here</h1>
        <p>The address may be wrong, or the page was removed.</p>
        <a className="button primary" href="/">
          Go to the start page
        </a>
      </main>
    </>
  );
}
