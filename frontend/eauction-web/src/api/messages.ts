import { api } from "./index";

// Each row in inbox/sent
export type MsgRow = {
  id: number;
  otherUsername: string;
  subject: string;
  bodyPreview: string;
  read: boolean;
};

// Full message details
export type MsgDetail = {
  id: number;
  senderId: number;        
  senderUsername: string;
  receiverId: number;        
  receiverUsername: string;
  subject: string;
  body: string;
  createdAt: string;
  read?: boolean;
};

// Send a new message, returns the new message ID
export async function sendMessage(receiverId: number, subject: string, body: string, auctionId: number|null = null) {
  const { data } = await api.post(`/api/messages`, { receiverId, subject, body, auctionId });
  return data as number; 
}

// Mark a message as read
export async function inbox(page=0, size=20) {
  const { data } = await api.get(`/api/messages/inbox`, { params: { page, size }});
  return data as { content: MsgRow[]; totalElements: number; totalPages: number; number: number };
}

// Mark a message as read
export async function sent(page=0, size=20) {
  const { data } = await api.get(`/api/messages/sent`, { params: { page, size }});
  return data as { content: MsgRow[]; totalElements: number; totalPages: number; number: number };
}

// Get count of unread messages
export async function unreadCount() {
  const { data } = await api.get(`/api/messages/unread-count`);
  return data as number;
}

// Get full message details
export async function readMessage(id: number) {
  const { data } = await api.get(`/api/messages/${id}`);
  return data as MsgDetail;
}

// Compose a new message (general purpose)
export async function compose(payload: { auctionId?: number|null; receiverId?: number; receiverUsername?: string; subject: string; body: string; }) {
  const { data } = await api.post(`/api/messages`, payload);
  return data as number;
}

// Delete a message from inbox or sent
export async function removeMessage(id: number, box: "inbox"|"sent") {
  await api.delete(`/api/messages/${id}`, { params: { box } });
}
