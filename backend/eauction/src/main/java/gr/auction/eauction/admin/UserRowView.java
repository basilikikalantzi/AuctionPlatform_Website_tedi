package gr.auction.eauction.admin;

import java.sql.Timestamp;

public interface UserRowView {
  Integer getId();
  String getUsername();
  String getEmail();
  String getRole();
  boolean isApproved();
  Timestamp getCreatedAt();
}
