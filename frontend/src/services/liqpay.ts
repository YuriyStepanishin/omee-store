export type Checkout = {data:string;signature:string};

export function openLiqPay({data,signature}:Checkout) {
  const form=document.createElement('form');
  form.action='https://www.liqpay.ua/api/3/checkout';
  form.method='post';
  for(const [name,value] of Object.entries({data,signature})){
    const input=document.createElement('input');
    input.type='hidden';
    input.name=name;
    input.value=value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
  form.remove();
}
