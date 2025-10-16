package gr.auction.eauction.message;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.auctions.repository.AuctionRepository;
import gr.auction.eauction.message.dto.MessageDtos;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;

@Service
@RequiredArgsConstructor
@Transactional
public class MessageService {

  private final MessageRepository repo;
  private final UserRepository users;
  private final AuctionRepository auctions;

  // List messages in inbox or sent
  @Transactional(readOnly = true)
  public Page<MessageDtos.ListRow> list(UserEntity me, String box, Pageable pageable) {
    if (box == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "box is required");

    Page<MessageEntity> page;
    switch (box.toLowerCase()) {
      case "sent":
        page = repo.findBySenderIdAndDeletedBySenderFalseOrderByCreatedAtDesc(me.getId(), pageable);
        break;
      case "inbox":
        page = repo.findByReceiverIdAndDeletedByReceiverFalseOrderByCreatedAtDesc(me.getId(), pageable);
        break;
      default:
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "box must be 'inbox' or 'sent'");
    }

    return page.map(m -> MessageDtos.ListRow.builder()
        .id(m.getId())
        .senderId(m.getSender().getId())
        .senderUsername(m.getSender().getUsername())
        .receiverId(m.getReceiver().getId())
        .receiverUsername(m.getReceiver().getUsername())
        .auctionId(m.getAuction() == null ? null : Long.valueOf(m.getAuction().getId()))
        .subject(m.getSubject())
        .preview(preview(m.getBody()))
        .read(m.isRead())
        .createdAt(m.getCreatedAt())
        .build()
    );
  }

  @Transactional(readOnly = true)
  public long unreadCount(UserEntity me) {
    return repo.countByReceiverIdAndReadAtIsNullAndDeletedByReceiverFalse(me.getId());
  }

  @Transactional
  public MessageDtos.Detail read(UserEntity me, Long id) {
    MessageEntity m = repo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "message not found"));
    boolean isSender = m.getSender().getId().equals(me.getId());
    boolean isReceiver = m.getReceiver().getId().equals(me.getId());
    if (!isSender && !isReceiver) {
      throw new ResponseStatusException(HttpStatus.FORBIDDEN, "not allowed");
    }
    if (isReceiver && m.getReadAt() == null) {
      m.setReadAt(Instant.now());
      repo.save(m);
    }
    return MessageDtos.Detail.builder()
        .id(m.getId())
        .senderId(m.getSender().getId())
        .senderUsername(m.getSender().getUsername())
        .receiverId(m.getReceiver().getId())
        .receiverUsername(m.getReceiver().getUsername())
        .auctionId(m.getAuction() == null ? null : Long.valueOf(m.getAuction().getId()))
        .subject(m.getSubject())
        .body(m.getBody())
        .read(m.isRead())
        .createdAt(m.getCreatedAt())
        .readAt(m.getReadAt())
        .build();
  }

  @Transactional
  public Long compose(UserEntity me, MessageDtos.ComposeRequest req) {
    if (req == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "missing request");

    if (req.getSubject() == null || req.getSubject().trim().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "subject is required");
    }
    if (req.getBody() == null || req.getBody().trim().isEmpty()) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "body is required");
    }

    // find receiver
    UserEntity receiver = null;
    if (req.getReceiverId() != null) {
      receiver = users.findById(req.getReceiverId())
          .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "receiver not found"));
    } else if (req.getReceiverUsername() != null && !req.getReceiverUsername().trim().isEmpty()) {
      receiver = users.findByUsername(req.getReceiverUsername().trim())
          .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "receiver not found"));
    } else {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "receiver is required");
    }

    if (receiver.getId().equals(me.getId())) {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "cannot send message to yourself");
    }

    // find auction (if any)
    AuctionEntity auction = null;
    if (req.getAuctionId() != null) {
      int aid;
      try {
        aid = Math.toIntExact(req.getAuctionId());
      } catch (ArithmeticException ex) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "invalid auction id");
      }
      auction = auctions.findById(aid)
          .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "auction not found"));
    }

    // create and save message
    MessageEntity m = new MessageEntity();
    m.setSender(me);
    m.setReceiver(receiver);
    m.setAuction(auction);
    m.setSubject(req.getSubject().trim());
    m.setBody(req.getBody());
    m.setCreatedAt(Instant.now());
    repo.save(m);
    return m.getId();
  }

  // Soft-delete a message from inbox or sent
  @Transactional
  public void softDelete(UserEntity me, Long id, String box) {
    MessageEntity m = repo.findById(id)
        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "message not found"));

    if ("sent".equalsIgnoreCase(box)) {
      if (!m.getSender().getId().equals(me.getId())) {
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "not allowed");
      }
      if (!m.isDeletedBySender()) {
        m.setDeletedBySender(true);
        repo.save(m);
      }
    } else if ("inbox".equalsIgnoreCase(box)) {
      if (!m.getReceiver().getId().equals(me.getId())) {
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "not allowed");
      }
      if (!m.isDeletedByReceiver()) {
        m.setDeletedByReceiver(true);
        repo.save(m);
      }
    } else {
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "box must be 'inbox' or 'sent'");
    }
  }

  // ---------------- helpers ----------------

  private static String preview(String body) {
    if (body == null) return "";
    String trimmed = body.trim().replaceAll("\\s+", " ");
    return trimmed.length() <= 120 ? trimmed : trimmed.substring(0, 117) + "...";
  }
}
