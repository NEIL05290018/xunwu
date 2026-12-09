package com.example.demo;

import static org.junit.jupiter.api.Assertions.*;
import com.example.demo.dto.MarketRequests.*;
import com.example.demo.service.*;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.*;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
@SpringBootTest
class MediaValidationTests extends DatabaseTestSupport {
  @Autowired CatalogService catalog;
  @Autowired AccountService accounts;
  @Autowired ProductImages validator;
  private String image(String format,int width,int height) throws Exception {
    var out=new ByteArrayOutputStream();assertTrue(ImageIO.write(new BufferedImage(width,height,BufferedImage.TYPE_INT_RGB),format,out));
    return "data:image/"+(format.equals("jpg")?"jpeg":format)+";base64,"+Base64.getEncoder().encodeToString(out.toByteArray());
  }
  @Test void decodesPngJpegAndWebpContents() throws Exception {
    validator.validate(image("png",2,2));validator.validate(image("jpg",2,2));
    // 1×1 WebP，浏览器和服务器均须真正解码成功。
    validator.validate("data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA");
  }
  @Test void rejectsCorruptMissingAndMismatchedImagesWithoutPartialProduct() throws Exception {
    int before=jdbc.queryForObject("SELECT COUNT(*) FROM products",Integer.class);
    for(String invalid:List.of("data:image/png;base64,AAAA","/assets/not-present.svg",image("png",2,2).replace("image/png","image/jpeg"))) {
      assertThrows(BusinessException.class,()->catalog.save(1,null,new ProductInput("图片损坏","不应残留",1000,"生活用品",true,true,List.of(invalid))));
    }
    assertEquals(before,jdbc.queryForObject("SELECT COUNT(*) FROM products",Integer.class));
  }
  @Test void rejectsExcessiveDimensionsBeforeFullDecode() throws Exception {
    assertThrows(BusinessException.class,()->validator.validate(image("png",8193,1)));
  }
  @Test void telephoneValidationPreservesExistingAddressOnFailure() {
    String old=jdbc.queryForObject("SELECT recipient_phone FROM addresses WHERE address_id=1",String.class);
    assertThrows(BusinessException.class,()->accounts.address(1,1,new AddressInput("收件人","abc","完整地址")));
    assertEquals(old,jdbc.queryForObject("SELECT recipient_phone FROM addresses WHERE address_id=1",String.class));
    accounts.address(1,1,new AddressInput("收件人","+86 139-1234-5678","完整地址"));
    assertEquals("+86 139-1234-5678",jdbc.queryForObject("SELECT recipient_phone FROM addresses WHERE address_id=1",String.class));
  }
}
