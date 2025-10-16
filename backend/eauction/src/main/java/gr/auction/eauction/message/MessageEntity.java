package gr.auction.eauction.message;

import gr.auction.eauction.auctions.entity.AuctionEntity;
import gr.auction.eauction.user.UserEntity;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import java.time.Instant;

@Entity
@Table(name = "messages")
@Getter
@Setter
public class MessageEntity {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  // optional reference to an auction
  @ManyToOne(fetch = FetchType.LAZY, optional = true)
  @JoinColumn(name = "auction_id")
  private AuctionEntity auction;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "sender_id", nullable = false)
  private UserEntity sender;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "receiver_id", nullable = false)
  private UserEntity receiver;

  @Column(length = 150, nullable = false)
  private String subject;

  @Column(columnDefinition = "TEXT", nullable = false)
  private String body;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt = Instant.now();

  @Column(name = "read_at")
  private Instant readAt;

  @Column(name = "deleted_by_sender", nullable = false)
  private boolean deletedBySender = false;

  @Column(name = "deleted_by_receiver", nullable = false)
  private boolean deletedByReceiver = false;

  @Transient
  public boolean isRead() {
    return readAt != null;
  }
}
