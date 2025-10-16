package gr.auction.eauction.user;

import gr.auction.eauction.location.LocationEntity;
import jakarta.persistence.*;
import lombok.Getter; import lombok.Setter;

@Entity @Table(name = "users")
@Getter @Setter
public class UserEntity {
  // This class represents a user in the auction platform database

  // Primary key for the user
  @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Integer id;

  // Unique username for login and identification
  @Column(nullable = false, unique = true, length = 50)
  private String username;

  // Hashed password for secure authentication
  @Column(name = "password_hash", nullable = false, length = 255)
  private String passwordHash;

  // Email address for contact and notifications
  @Column(length = 100) private String email;
  // First name of the user
  @Column(length = 50)  private String firstName;
  // Last name of the user
  @Column(length = 50)  private String lastName;
  // Phone number for contact
  @Column(length = 20)  private String phone;

  @ManyToOne(fetch = FetchType.LAZY, optional = true)
  @JoinColumn(name = "location_id")
  // User's location (can be null)
  private LocationEntity location;

  // Tax identification number (AFM) for legal purposes
  @Column(length = 20) private String afm;

  // User roles define permissions and access levels
  public enum Role { visitor, bidder, seller, admin }

  // Role assigned to the user (default is visitor)
  @Enumerated(EnumType.STRING)
  @Column(nullable = false, columnDefinition = "ENUM('visitor','bidder','seller','admin')")
  private Role role = Role.visitor;

  // True if the user is approved by an administrator
  @Column(nullable = false) private boolean approved = false;

  // Timestamp when the user account was created
  @Column(name="created_at", insertable=false, updatable=false)
  private java.sql.Timestamp createdAt;
}
