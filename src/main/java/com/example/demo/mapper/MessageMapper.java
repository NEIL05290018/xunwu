package com.example.demo.mapper;

import com.example.demo.model.Message;
import java.util.List;
import org.apache.ibatis.annotations.Param;

/** messages 表的数据访问接口；SQL 位于同名 Mapper XML。 */
public interface MessageMapper {
  @org.apache.ibatis.annotations.Select("SELECT product_id,snapshot_title FROM messages WHERE conversation_id=#{id} AND product_id=#{pid} AND message_type='PRODUCT' ORDER BY message_id DESC LIMIT 1")
  Message context(@Param("id") int id,@Param("pid") int pid);
  List<Message> findAll();

  int insert(Message value);

  Message findById(@Param("id") int id);

  int update(Message value);

  int deleteById(@Param("id") int id);

  List<Message> findAfter(@Param("id") int conversationId, @Param("after") int after);

  Message lastMessage(@Param("id") int conversationId);
}
