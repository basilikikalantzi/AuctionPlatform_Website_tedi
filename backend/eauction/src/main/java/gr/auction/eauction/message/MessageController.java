package gr.auction.eauction.message;

import gr.auction.eauction.message.dto.MessageDtos;
import gr.auction.eauction.user.UserEntity;
import gr.auction.eauction.user.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.web.bind.annotation.*;
import org.springframework.security.core.context.SecurityContextHolder;

@RestController
@RequestMapping("/api/messages")
@RequiredArgsConstructor
public class MessageController {
  private final MessageService service;
  private final UserRepository users;

  private UserEntity me() {
    String username = SecurityContextHolder.getContext().getAuthentication().getName();
    return users.findByUsername(username).orElseThrow();
  }

  // ---- LIST (query style) ----
  @GetMapping
  public Page<MessageDtos.ListRow> list(@RequestParam String box, Pageable pageable) {
    return service.list(me(), box, pageable);
  }

  // ---- LIST (path style: /api/messages/inbox ή /sent) ----
  @GetMapping("/{box:(?:inbox|sent)}")
  public Page<MessageDtos.ListRow> listByPath(@PathVariable String box, Pageable pageable) {
    return service.list(me(), box, pageable);
  }

  // ---- UNREAD COUNT ----
  @GetMapping("/unread-count")
  public long unreadCount() { return service.unreadCount(me()); }

  // ---- READ (only aritmeitc ids) ----
  @GetMapping("/{id:\\d+}")
  public MessageDtos.Detail read(@PathVariable Long id) { return service.read(me(), id); }

  // ---- COMPOSE ----
  @PostMapping
  public Long compose(@RequestBody MessageDtos.ComposeRequest req) { return service.compose(me(), req); }

  // ---- DELETE (only aritmeitc ids) ----
  @DeleteMapping("/{id:\\d+}")
  public void delete(@PathVariable Long id, @RequestParam String box) { service.softDelete(me(), id, box); }
}
