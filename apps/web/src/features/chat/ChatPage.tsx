import {
  Inbox,
  MessageCircle,
  RefreshCw,
  Send,
  Store,
  User,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  LoadingBlock,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';
import { APP_FLAVOR, type Tone } from '@/lib/constants';
import { cn } from '@/lib/cn';
import { formatRelative, formatTime, initials, shortId } from '@/lib/format';
import {
  ChatConversationKind,
  ChatConversationStatus,
  ChatParticipantRole,
  type ChatMessageView,
  type ConversationView,
  type RestaurantListItem,
} from '@/lib/types';
import { isApiError } from '@/services/context';
import { useStore } from '@/store/useStore';

const CONVERSATION_POLL_MS = 5000;
const MESSAGE_POLL_MS = 3000;

const KIND_META: Record<
  ChatConversationKind,
  { label: string; tone: Tone; icon: typeof MessageCircle }
> = {
  SHIPPER_CUSTOMER: { label: 'Tài xế - Khách', tone: 'brand', icon: User },
  SHIPPER_RESTAURANT: { label: 'Tài xế - Nhà hàng', tone: 'emerald', icon: Store },
};

const ROLE_LABEL: Record<ChatParticipantRole, string> = {
  CUSTOMER: 'Khách',
  RESTAURANT: 'Nhà hàng',
  SHIPPER: 'Tài xế',
};

export function ChatPage() {
  const client = useStore((s) => s.client);
  const auth = useStore((s) => s.auth);
  const toast = useStore((s) => s.toast);
  const selectedRestaurantId = useStore((s) => s.selectedRestaurantId);
  const setSelectedRestaurant = useStore((s) => s.setSelectedRestaurant);
  const [searchParams, setSearchParams] = useSearchParams();

  const [restaurants, setRestaurants] = useState<RestaurantListItem[]>([]);
  const [restaurantsLoading, setRestaurantsLoading] = useState(APP_FLAVOR === 'restaurant');
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(() => searchParams.get('conversationId'));
  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const aliveRef = useRef(true);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const restaurantMode = APP_FLAVOR === 'restaurant';

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!restaurantMode) return;
    let cancelled = false;
    async function loadRestaurants() {
      setRestaurantsLoading(true);
      try {
        const data = await client.listRestaurants();
        if (!cancelled) setRestaurants(data);
      } catch (e) {
        if (isApiError(e)) toast('error', e.message);
        else toast('error', 'Có lỗi xảy ra');
      } finally {
        if (!cancelled) setRestaurantsLoading(false);
      }
    }
    void loadRestaurants();
    return () => {
      cancelled = true;
    };
  }, [client, restaurantMode, toast]);

  useEffect(() => {
    if (!restaurantMode || restaurants.length === 0) return;
    const valid =
      selectedRestaurantId != null &&
      restaurants.some((restaurant) => restaurant.id === selectedRestaurantId);
    if (!valid) setSelectedRestaurant(restaurants[0].id);
  }, [restaurantMode, restaurants, selectedRestaurantId, setSelectedRestaurant]);

  const selectedRestaurant = useMemo(
    () => restaurants.find((restaurant) => restaurant.id === selectedRestaurantId) ?? null,
    [restaurants, selectedRestaurantId],
  );

  const canLoadConversations = !restaurantMode || selectedRestaurantId != null;

  const loadConversations = useCallback(
    async (showSpinner = false) => {
      if (!canLoadConversations) {
        setConversations([]);
        setConversationsLoading(false);
        return;
      }
      if (showSpinner) setConversationsLoading(true);
      try {
        const data = await client.listConversations({
          restaurantId: restaurantMode ? selectedRestaurantId ?? undefined : undefined,
        });
        if (aliveRef.current) setConversations(data);
      } catch (e) {
        if (showSpinner) {
          if (isApiError(e)) toast('error', e.message);
          else toast('error', 'Có lỗi xảy ra');
        }
      } finally {
        if (showSpinner && aliveRef.current) setConversationsLoading(false);
      }
    },
    [canLoadConversations, client, restaurantMode, selectedRestaurantId, toast],
  );

  useEffect(() => {
    void loadConversations(true);
    if (!canLoadConversations) return;
    const id = window.setInterval(() => void loadConversations(false), CONVERSATION_POLL_MS);
    return () => window.clearInterval(id);
  }, [canLoadConversations, loadConversations]);

  useEffect(() => {
    if (conversations.length === 0) {
      setActiveId(null);
      return;
    }
    const urlId = searchParams.get('conversationId');
    const preferred = urlId ?? activeId;
    const next = conversations.some((conversation) => conversation.id === preferred)
      ? preferred
      : conversations[0].id;
    if (next && next !== activeId) setActiveId(next);
  }, [activeId, conversations, searchParams]);

  const activeConversation = useMemo(
    () => conversations.find((conversation) => conversation.id === activeId) ?? null,
    [activeId, conversations],
  );
  const activeClosed = activeConversation?.status === ChatConversationStatus.CLOSED;

  const openConversation = (conversationId: string) => {
    setActiveId(conversationId);
    setSearchParams({ conversationId }, { replace: true });
  };

  const loadMessages = useCallback(
    async (showSpinner = false) => {
      if (!activeConversation) {
        setMessages([]);
        return;
      }
      if (showSpinner) setMessagesLoading(true);
      try {
        const data = await client.listMessages(activeConversation.id);
        if (aliveRef.current) setMessages(data);
      } catch (e) {
        if (showSpinner) {
          if (isApiError(e)) toast('error', e.message);
          else toast('error', 'Có lỗi xảy ra');
        }
      } finally {
        if (showSpinner && aliveRef.current) setMessagesLoading(false);
      }
    },
    [activeConversation, client, toast],
  );

  useEffect(() => {
    void loadMessages(true);
    if (!activeConversation) return;
    const id = window.setInterval(() => void loadMessages(false), MESSAGE_POLL_MS);
    return () => window.clearInterval(id);
  }, [activeConversation, loadMessages]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeConversation || draft.trim().length === 0) return;

    setSending(true);
    try {
      await client.sendMessage(activeConversation.id, draft);
      setDraft('');
      await Promise.all([loadMessages(false), loadConversations(false)]);
    } catch (e) {
      if (isApiError(e)) toast('error', e.message);
      else toast('error', 'Có lỗi xảy ra');
    } finally {
      if (aliveRef.current) setSending(false);
    }
  }

  const showRestaurantLoading = restaurantMode && restaurantsLoading;

  return (
    <div>
      <PageHeader
        icon={<MessageCircle className="h-5 w-5" />}
        title="Tin nhắn"
        subtitle={restaurantMode && selectedRestaurant ? selectedRestaurant.name : 'Các hội thoại theo đơn hàng.'}
        actions={
          restaurantMode && restaurants.length > 0 ? (
            <Select
              aria-label="Chọn nhà hàng"
              className="min-w-48"
              value={selectedRestaurantId ?? ''}
              onChange={(event) => setSelectedRestaurant(event.target.value)}
            >
              {restaurants.map((restaurant) => (
                <option key={restaurant.id} value={restaurant.id}>
                  {restaurant.name}
                </option>
              ))}
            </Select>
          ) : undefined
        }
      />

      {showRestaurantLoading ? (
        <LoadingBlock label="Đang tải nhà hàng…" />
      ) : (
        <div className="grid min-h-[560px] grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <Card className="overflow-hidden">
            <CardHeader
              title="Hội thoại"
              subtitle={`${conversations.length} cuộc trò chuyện`}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  title="Làm mới"
                  aria-label="Làm mới hội thoại"
                  onClick={() => void loadConversations(true)}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              }
            />
            <div className="max-h-[520px] overflow-y-auto">
              {conversationsLoading ? (
                <div className="p-5">
                  <LoadingBlock label="Đang tải hội thoại…" />
                </div>
              ) : conversations.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<Inbox className="h-10 w-10" />}
                    title="Chưa có hội thoại"
                    description="Mở từ một đơn đã có tài xế để bắt đầu."
                  />
                </div>
              ) : (
                conversations.map((conversation) => (
                  <ConversationButton
                    key={conversation.id}
                    conversation={conversation}
                    active={conversation.id === activeConversation?.id}
                    onClick={() => openConversation(conversation.id)}
                  />
                ))
              )}
            </div>
          </Card>

          <Card className="flex min-h-[560px] flex-col overflow-hidden">
            {activeConversation ? (
              <>
                <ChatHeader conversation={activeConversation} />
                <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-slate-50/70 p-4">
                  {messagesLoading ? (
                    <LoadingBlock label="Đang tải tin nhắn…" />
                  ) : messages.length === 0 ? (
                    <EmptyState
                      icon={<MessageCircle className="h-10 w-10" />}
                      title="Chưa có tin nhắn"
                      description="Gửi tin đầu tiên để bắt đầu trao đổi."
                      className="border-none bg-transparent"
                    />
                  ) : (
                    messages.map((message) => (
                      <MessageBubble key={message.id} message={message} mine={message.senderId === auth?.sub} />
                    ))
                  )}
                </div>
                <form onSubmit={submit} className="border-t border-slate-100 bg-white p-4">
                  {activeClosed && (
                    <p className="mb-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                      Hội thoại đã đóng vì đơn hàng đã kết thúc.
                    </p>
                  )}
                  <div className="flex items-end gap-3">
                    <Field className="flex-1">
                      <Textarea
                        rows={2}
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        placeholder="Nhập tin nhắn…"
                        className="min-h-12 max-h-28"
                        disabled={activeClosed}
                      />
                    </Field>
                    <Button type="submit" loading={sending} disabled={activeClosed || draft.trim().length === 0}>
                      <Send className="h-4 w-4" />
                      Gửi
                    </Button>
                  </div>
                </form>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-5">
                <EmptyState
                  icon={<MessageCircle className="h-10 w-10" />}
                  title="Chọn một hội thoại"
                  description="Các tin nhắn sẽ hiển thị ở đây."
                  className="w-full border-none bg-transparent"
                />
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function ConversationButton({
  conversation,
  active,
  onClick,
}: {
  conversation: ConversationView;
  active: boolean;
  onClick: () => void;
}) {
  const meta = KIND_META[conversation.kind];
  const Icon = meta.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'block w-full border-b border-slate-100 px-4 py-3 text-left transition-colors',
        active ? 'bg-brand-50' : 'bg-white hover:bg-slate-50',
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className={cn(
            'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
            active ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500',
          )}
        >
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold text-slate-900">{meta.label}</p>
            <span className="shrink-0 text-[10px] text-slate-400">
              {formatRelative(conversation.updatedAt)}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">Đơn #{shortId(conversation.orderId)}</p>
          {conversation.status === ChatConversationStatus.CLOSED && (
            <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-slate-400">Đã đóng</p>
          )}
          <p className="mt-1 truncate text-xs text-slate-500">
            {conversation.lastMessage?.body ?? 'Chưa có tin nhắn'}
          </p>
        </div>
      </div>
    </button>
  );
}

function ChatHeader({ conversation }: { conversation: ConversationView }) {
  const meta = KIND_META[conversation.kind];
  const Icon = conversation.kind === ChatConversationKind.SHIPPER_CUSTOMER ? User : Store;
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">{meta.label}</h3>
          <p className="mt-0.5 text-xs text-slate-500">Đơn #{shortId(conversation.orderId)}</p>
        </div>
      </div>
      <Badge tone={meta.tone} dot>
        {conversation.status === ChatConversationStatus.CLOSED ? 'Đã đóng' : `${conversation.messageCount} tin`}
      </Badge>
    </div>
  );
}

function MessageBubble({ message, mine }: { message: ChatMessageView; mine: boolean }) {
  const roleLabel = ROLE_LABEL[message.senderRole];
  const name = message.senderName ?? roleLabel;
  return (
    <div className={cn('flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
      {!mine && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-xs font-semibold text-slate-500 shadow-sm">
          {initials(name)}
        </span>
      )}
      <div className={cn('max-w-[78%]', mine && 'text-right')}>
        <div
          className={cn(
            'rounded-2xl px-3 py-2 text-sm shadow-sm',
            mine
              ? 'rounded-br-md bg-brand-500 text-white'
              : 'rounded-bl-md border border-slate-200 bg-white text-slate-700',
          )}
        >
          {message.body}
        </div>
        <p className="mt-1 text-[10px] text-slate-400">
          {mine ? 'Bạn' : `${name} · ${roleLabel}`} · {formatTime(message.createdAt)}
        </p>
      </div>
      {mine && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-brand-700">
          <User className="h-4 w-4" />
        </span>
      )}
    </div>
  );
}
