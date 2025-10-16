package gr.auction.eauction.message.dto;

import lombok.*;
import java.time.Instant;

public class MessageDtos {

  // Request from frontend for composing
  @Getter @Setter @NoArgsConstructor @AllArgsConstructor
  public static class ComposeRequest {
    private Long    auctionId;          // optional (BIGINT)
    private Integer receiverId;         // optional (INT) - either this
    private String  receiverUsername;   // optional
    private String  subject;
    private String  body;
  }

  //Items for inbox/sent list
  @Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
  public static class ListRow {
    private Long    id;
    private Integer senderId;    private String senderUsername;
    private Integer receiverId;  private String receiverUsername;
    private Long    auctionId;
    private String  subject;
    private String  preview;
    private boolean read;
    private Instant createdAt;
  }

  // Full details of a message
  @Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
  public static class Detail {
    private Long    id;
    private Integer senderId;    private String senderUsername;
    private Integer receiverId;  private String receiverUsername;
    private Long    auctionId;
    private String  subject;     private String body;
    private boolean read;        private Instant createdAt; private Instant readAt;
  }
}
