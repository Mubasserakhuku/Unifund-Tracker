import { AppShell } from './components/AppShell';
import { LoginPage } from './components/LoginPage';
import { ToastContainer } from './components/ToastContainer';
import { UniFundProvider, useUniFundStore } from './store/useUniFundStore';

function UniFundRouter() {
  const { currentUser } = useUniFundStore();
  return (
    <>
      {currentUser ? <AppShell /> : <LoginPage />}
      <ToastContainer />
    </>
  );
}

export default function App() {
  return (
    <UniFundProvider>
      <UniFundRouter />
    </UniFundProvider>
  );
}
