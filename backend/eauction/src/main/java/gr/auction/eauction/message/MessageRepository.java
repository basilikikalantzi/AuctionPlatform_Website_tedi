package gr.auction.eauction.message;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface MessageRepository extends JpaRepository<MessageEntity, Long> {

  // List of sent messages (hide those "deleted" by sender)
  @EntityGraph(attributePaths = {"sender", "receiver", "auction"})
  Page<MessageEntity> findBySenderIdAndDeletedBySenderFalseOrderByCreatedAtDesc(Integer senderId, Pageable pageable);

  //List of inbox messages (hide those "deleted" by receiver)
  @EntityGraph(attributePaths = {"sender", "receiver", "auction"})
  Page<MessageEntity> findByReceiverIdAndDeletedByReceiverFalseOrderByCreatedAtDesc(Integer receiverId, Pageable pageable);

  // Unread (those without readAt and not "deleted" by receiver)
  long countByReceiverIdAndReadAtIsNullAndDeletedByReceiverFalse(Integer receiverId);
}
