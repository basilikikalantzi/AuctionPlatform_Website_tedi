package gr.auction.eauction.user;

import gr.auction.eauction.admin.UserRowView;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

// Repository interface for user-related database operations
public interface UserRepository extends JpaRepository<UserEntity, Integer> {

  // Find a user by their username
  Optional<UserEntity> findByUsername(String username);

  // Check if a user exists by username
  boolean existsByUsername(String username);
  // Check if a user exists by email
  boolean existsByEmail(String email);
  // Check if a user exists by tax ID (AFM)
  boolean existsByAfm(String afm);

  // Returns a paginated list of users, ordered by creation date (for admin views)
  Page<UserRowView> findAllByOrderByCreatedAtDesc(Pageable pageable);

  
}
