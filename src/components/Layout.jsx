import Sidebar from './Sidebar';

const Layout = ({ children }) => {
  return (
    <div className="flex h-screen bg-gray-50 dark:bg-gray-900">
      <Sidebar />
      <main className="flex-1 overflow-y-auto lg:ml-0">
        {/* Add top padding on mobile to account for toggle button */}
        <div className="pt-16 lg:pt-4 p-4 lg:p-8">
          {children}
        </div>
      </main>
    </div>
  );
};

export default Layout;
