'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { ChatWindow } from '@/components/Chat/ChatWindow';
import { Sidebar } from '@/components/Sidebar/Sidebar';
import { useChat } from '@/hooks/useChat';
import { useConversations } from '@/hooks/useConversations';

const LazySettingsModal = dynamic(
  () => import('@/components/UI/SettingsModal').then((m) => m.SettingsModal),
  { ssr: false }
);

export default function HomePage() {
  const {
    filteredConversations,
    activeConversation,
    activeId,
    searchQuery,
    setSearchQuery,
    settings,
    updateSettings,
    createConversation,
    selectConversation,
    renameConversation,
    deleteConversation,
    clearConversationMessages,
    updateConversation,
  } = useConversations();

  const {
    isStreaming,
    statusPhase,
    statusDetail,
    streamingMessageId,
    sendMessage,
    stopGenerating,
    editAndResend,
    regenerateAssistantMessage,
  } = useChat({
    conversation: activeConversation,
    settings,
    updateConversation,
  });

  const [sidebarDesktopOpen, setSidebarDesktopOpen] = useState(true);
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-background text-foreground">
      <Sidebar
        conversations={filteredConversations}
        activeId={activeId}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onNewChat={() => {
          if (isStreaming) stopGenerating();
          createConversation();
        }}
        onSelectConversation={(id) => {
          if (isStreaming) stopGenerating();
          selectConversation(id);
        }}
        onRenameConversation={renameConversation}
        onDeleteConversation={(id) => {
          if (id === activeId && isStreaming) stopGenerating();
          deleteConversation(id);
        }}
        desktopOpen={sidebarDesktopOpen}
        mobileOpen={sidebarMobileOpen}
        onCloseDesktop={() => setSidebarDesktopOpen(false)}
        onCloseMobile={() => setSidebarMobileOpen(false)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <ChatWindow
          conversation={activeConversation}
          settings={settings}
          isStreaming={isStreaming}
          statusPhase={statusPhase}
          statusDetail={statusDetail}
          streamingMessageId={streamingMessageId}
          sidebarDesktopOpen={sidebarDesktopOpen}
          onOpenDesktopSidebar={() => setSidebarDesktopOpen(true)}
          onOpenMobileSidebar={() => setSidebarMobileOpen(true)}
          onSendMessage={sendMessage}
          onStopGenerating={stopGenerating}
          onEditAndResend={editAndResend}
          onRegenerate={regenerateAssistantMessage}
          onClearConversation={() => {
            if (activeConversation) {
              clearConversationMessages(activeConversation.id);
            }
          }}
          onUpdateSettings={updateSettings}
        />
      </main>

      {settingsOpen && (
        <LazySettingsModal
          open={settingsOpen}
          settings={settings}
          onUpdateSettings={updateSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
