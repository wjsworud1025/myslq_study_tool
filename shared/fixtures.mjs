export const mappings = {
  customer: {
    table: "고객",
    columns: [
      "고객번호",
      "고객회사명",
      "담당자명",
      "담당자직위",
      "주소",
      "도시",
      "지역",
      "전화번호",
      "마일리지",
    ],
  },
  department: { table: "부서", columns: ["부서번호", "부서명"] },
  employee: {
    table: "사원",
    columns: [
      "사원번호",
      "이름",
      "영문이름",
      "직위",
      "성별",
      "생일",
      "입사일",
      "주소",
      "도시",
      "지역",
      "집전화",
      "상사번호",
      "부서번호",
    ],
  },
  mileagegrade: {
    table: "마일리지등급",
    columns: ["등급명", "하한마일리지", "상한마일리지"],
  },
  order: {
    table: "주문",
    columns: ["주문번호", "고객번호", "사원번호", "주문일", "요청일", "발송일"],
  },
  orderdetail: {
    table: "주문세부",
    columns: ["주문번호", "제품번호", "단가", "주문수량", "할인율"],
  },
  product: {
    table: "제품",
    columns: ["제품번호", "제품명", "포장단위", "단가", "재고"],
  },
};
